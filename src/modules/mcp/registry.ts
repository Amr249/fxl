import 'server-only';
import { newToken } from '@/lib/crypto';
import { upload } from './uploads';
import * as a0 from '@/modules/accounting/actions';
import * as a1 from '@/modules/acd/actions';
import * as a2 from '@/modules/admin/digest-actions';
import * as a3 from '@/modules/agent/staff-actions';
import * as a4 from '@/modules/ai-score/actions';
import * as a5 from '@/modules/assistant/articles-actions';
import * as a6 from '@/modules/billing/staff-actions';
import * as a7 from '@/modules/claims/staff-actions';
import * as a8 from '@/modules/containers/actions';
import * as a9 from '@/modules/crm/actions';
import * as a10 from '@/modules/customers/actions';
import * as a11 from '@/modules/documents/staff-actions';
import * as a12 from '@/modules/finance/actions';
import * as a13 from '@/modules/handoff/actions';
import * as a14 from '@/modules/labels/actions';
import * as a15 from '@/modules/leads/actions';
import * as a16 from '@/modules/notify/template-actions';
import * as a17 from '@/modules/performance/actions';
import * as a18 from '@/modules/pricing/actions';
import * as a19 from '@/modules/purchasing/actions';
import * as a20 from '@/modules/quotes/actions';
import * as a21 from '@/modules/shipments/actions';
import * as a22 from '@/modules/shipments/status-actions';
import * as a23 from '@/modules/staff/actions';
import * as a24 from '@/modules/staff/bulk-actions';
import * as a25 from '@/modules/staff-entry/actions';
import * as a26 from '@/modules/store/admin-actions';
import * as a27 from '@/modules/support/staff-actions';
import * as a28 from '@/modules/tasks/actions';
import * as a29 from '@/modules/warehouse/ops-actions';
import * as a30 from '@/modules/warehouse/staff-actions';
import * as a31 from '@/modules/services/inspection/actions';
import * as a32 from '@/modules/services/supplier-payment/actions';

function op(name:string, roles:string, keys:string, run:(fd:FormData)=>Promise<unknown>) {
  return { name, roles:roles.split(' '), fields:keys.split(' ').filter(Boolean), run };
}

// Explicit staff entry points only. The actions themselves repeat all role and record checks.
export const registry = [
  op('files.upload', 'all', 'name mime base64 kind orderId customerId internal', fd => upload(fd,'document')),
  op('tasks.attach', 'all', 'name mime base64 taskId', fd => upload(fd,'task')),
  op('store.image', 'admin', 'name mime base64', fd => upload(fd,'image')),
  op('staff.addStaff', 'admin', 'name email phone role username', fd => {
    fd.set('password',newToken());
    return a23.addStaffAction(null,fd);
  }),
  op('staff.staffUsername','all','username',fd=>a23.staffUsernameAction(null,fd)),
  op('pricing.deskUsername','pricing','username',fd=>a18.deskUsernameAction(null,fd)),
  op('accounting.lookupRate', 'finance', 'currency forDay', fd => a0.lookupRateAction('ar',String(fd.get('currency')),String(fd.get('forDay')))),
  op('accounting.saveAccount', 'finance', 'isCash id code nameAr nameEn type parentId currency country active', fd => a0.saveAccountAction(null, fd)),
  op('accounting.deleteAccount', 'finance', 'id', fd => a0.deleteAccountAction(null, fd)),
  op('accounting.postEntry', 'finance', 'day memo lines accountId side amount currency rate customerCode note', fd => a0.postEntryAction(null, fd)),
  op('accounting.cancelEntry', 'finance', 'entryId day reason', fd => a0.cancelEntryAction(null, fd)),
  op('accounting.createVoucher', 'finance', 'kind cashAccountId counterAccountId customerCode day amount currency rate party description', fd => a0.createVoucherAction(null, fd)),
  op('accounting.period', 'finance', 'month op', fd => a0.periodAction(null, fd)),
  op('accounting.accountBulk', 'finance', 'ids cmd active', fd => a0.accountBulkAction(fd)),
  op('acd.acdSetBy', 'all', 'orderId by go', fd => a1.acdSetByAction(null, fd)),
  op('acd.acdSave', 'ops finance', 'id certificateNo note assigneeId goodsValue freightValue currency', fd => a1.acdSaveAction(null, fd)),
  op('acd.acdMove', 'ops', 'id to confirm', fd => a1.acdMoveAction(null, fd)),
  op('acd.acdUnlock', 'admin', 'id', fd => a1.acdUnlockAction(null, fd)),
  op('acd.acdFiles', 'ops', 'id role files', fd => a1.acdFilesAction(null, fd)),
  op('acd.acdFileRemove', 'ops', 'id fileId', fd => a1.acdFileRemoveAction(fd)),
  op('admin.sendSummaryToMe', 'admin', '', fd => a2.sendSummaryToMeAction(null, fd)),
  op('agent.gapDone', 'admin', 'id', fd => a3.gapDoneAction(fd)),
  op('ai-score.scoreCustomer', 'support', 'id', fd => a4.scoreCustomerAction(null, fd)),
  op('assistant.articleSave', 'admin', 'id title body active customers', fd => a5.articleSaveAction(null, fd)),
  op('assistant.articleDelete', 'admin', 'id', fd => a5.articleDeleteAction(fd)),
  op('assistant.articleBulk', 'admin', 'ids cmd active', fd => a5.articleBulkAction(fd)),
  op('billing.newInvoice', 'finance ops support', 'orderNo currency kind dueDays notes lines', fd => a6.newInvoiceAction(null, fd)),
  op('billing.voidInvoice', 'finance', 'invoiceId reason', fd => a6.voidInvoiceAction(null, fd)),
  op('billing.recordPayment', 'finance', 'invoiceId amount paidAt method note receipt go', fd => a6.recordPaymentAction(null, fd)),
  op('billing.reviewTransfer', 'finance', 'paymentId decision note amount', fd => a6.reviewTransferAction(null, fd)),
  op('billing.saveWaybill', 'finance', 'invoiceId registrationName origin dest senderName senderArea senderAddress senderPhone recipientName recipientArea recipientAddress recipientPhone shipmentType serviceType packages weightKg volWeightKg items reference supplierInvoice lengthCm widthCm heightCm', fd => a6.saveWaybillAction(null, fd)),
  op('billing.updateDraft', 'finance ops support', 'invoiceId currency kind notes lines', fd => a6.updateDraftAction(null, fd)),
  op('billing.approveDraft', 'finance', 'invoiceId', fd => a6.approveDraftAction(null, fd)),
  op('billing.withdrawApproval', 'finance', 'invoiceId', fd => a6.withdrawApprovalAction(null, fd)),
  op('billing.sendInvoice', 'finance ops support', 'invoiceId', fd => a6.sendInvoiceAction(null, fd)),
  op('billing.discardDraft', 'finance ops support', 'invoiceId', fd => a6.discardDraftAction(null, fd)),
  op('billing.createDraftsNow', 'finance', '', fd => a6.createDraftsNowAction(null, fd)),
  op('billing.saveShippingDefaults', 'finance', 'pricePerCbm currency', fd => a6.saveShippingDefaultsAction(null, fd)),
  op('billing.invoiceBulk', 'finance ops support', 'cmd ids', fd => a6.invoiceBulkAction(fd)),
  op('billing.paymentBulkConfirm', 'finance', 'ids', fd => a6.paymentBulkConfirmAction(fd)),
  op('claims.staffClaim', 'ops support finance', 'claimId status decidedAmount currency note', fd => a7.staffClaimAction(null, fd)),
  op('claims.claimBulkReview', 'ops support finance', 'ids', fd => a7.claimBulkReviewAction(fd)),
  op('containers.containerSave', 'ops', 'id number carrier voyage note type loadingPortId arrivalPortId departureOn etaOn prepDeadlineOn', fd => a8.containerSaveAction(null, fd)),
  op('containers.containerLink', 'ops', 'containerId shipmentId', fd => a8.containerLinkAction(fd)),
  op('containers.containerUnlink', 'ops', 'containerId shipmentId', fd => a8.containerUnlinkAction(fd)),
  op('containers.containerDelete', 'ops', 'id', fd => a8.containerDeleteAction(null, fd)),
  op('containers.containerStatus', 'ops', 'containerId stage note etaOn', fd => a8.containerStatusAction(null, fd)),
  op('containers.containerBulk', 'ops', 'ids cmd stage', fd => a8.containerBulkAction(fd)),
  op('crm.crmSave', 'support', 'id stage seriousness source followUpAt ownerId note', fd => a9.crmSaveAction(null, fd)),
  op('crm.followUpDone', 'support', 'id', fd => a9.followUpDoneAction(fd)),
  op('crm.saveStages', 'admin', 'ar_KEY en_KEY', fd => a9.saveStagesAction(null, fd)),
  op('crm.bulkAssign', 'admin', 'toId fromId all ids', fd => a9.bulkAssignAction(null, fd)),
  op('crm.customerStage', 'support', 'stage ids', fd => a9.customerStageAction(fd)),
  op('crm.customerAssign', 'admin', 'toId ids fromId all', fd => a9.customerAssignAction(fd)),
  op('customers.customerStatus', 'admin support', 'id status', fd => a10.customerStatusAction(fd)),
  op('documents.attachOrderDocuments', 'ops support finance', 'orderId kind files internal', fd => a11.attachOrderDocumentsAction(null, fd)),
  op('finance.setRate', 'finance', 'day currency rate', fd => a12.setRateAction(null, fd)),
  op('finance.saveEntry', 'finance', 'kind categoryId cashAccountId party description amount currency rate receipt id', fd => a12.saveEntryAction(null, fd)),
  op('finance.deleteEntry', 'finance', 'id', fd => a12.deleteEntryAction(null, fd)),
  op('finance.cancelEntry', 'finance', 'id note', fd => a12.cancelEntryAction(null, fd)),
  op('finance.decideExpense', 'admin', 'id decision note', fd => a12.decideExpenseAction(null, fd)),
  op('finance.saveCategory', 'finance', 'id kind nameAr nameEn accountId', fd => a12.saveCategoryAction(null, fd)),
  op('finance.toggleCategory', 'finance', 'id active', fd => a12.toggleCategoryAction(null, fd)),
  op('finance.addCost', 'finance', 'target containerId orderNo costType cashAccountId party description amount currency rate receipt', fd => a12.addCostAction(null, fd)),
  op('finance.createTransfer', 'finance', 'amount currency rate fromAccountId toAccountId sentOn reference note receipt', fd => a12.createTransferAction(null, fd)),
  op('finance.receiveTransfer', 'finance', 'amount currency rate id receivedOn', fd => a12.receiveTransferAction(null, fd)),
  op('finance.acceptMismatch', 'finance', 'id note', fd => a12.acceptMismatchAction(null, fd)),
  op('finance.deleteTransfer', 'finance', 'id', fd => a12.deleteTransferAction(null, fd)),
  op('finance.reviewProfit', 'finance', 'orderId note', fd => a12.reviewProfitAction(null, fd)),
  op('finance.undoProfitReview', 'finance', 'orderId', fd => a12.undoProfitReviewAction(null, fd)),
  op('finance.entryBulk', 'finance', 'cmd ids', fd => a12.entryBulkAction(fd)),
  op('handoff.handoff', 'support', 'orderId dept staffId note', fd => a13.handoffAction(null, fd)),
  op('labels.saveLabels', 'all', 'orderId n kg cbm side', fd => a14.saveLabelsAction(null, fd)),
  op('leads.editCustomer', 'support ops finance', 'id fullName country phone companyName email', fd => a15.editCustomerAction(null, fd)),
  op('leads.createLead', 'support', 'fullName country phone companyName email source ownerId note', fd => a15.createLeadAction(null, fd)),
  op('leads.createStaffOrder', 'support', 'type customerId cnCityId destCountry destCityId addressId mode seaMethod delivery portId containers isConsolidation supplierCount cargoDescription docPurchase docInvoice docOrigin docPacking packingMethod supplierName supplierPhone supplierNotes receiptIds madeInChinaLabel reinforcedPacking qty commercialName crNumber taxNumber exportCountry importCountry blNo arrivalDate goodsDescription goodsValue currency needsDelivery items budget needShipping inspection country fromCityId toCityId pickupAddress dropoffAddressId dropoffText vehicleType pieces weightKg cbm pickupDate links productName specs unit targetPrice manufacturing customisation certificates samples neededBy purpose fairName fromDate toDate travellers services interests condition make model year vin purchase sellerName sellerContact shipMethod customs description kind lengthM widthM heightM weightT purchased readyDate deliverTo products quantity supplierContact supplierCityId poRef inspectionType checks ack', fd => a15.createStaffOrderAction(null, fd)),
  op('notify.saveTemplate', 'admin', 'event intent title_ar title_en title_zh body_ar body_en body_zh', fd => a16.saveTemplateAction(null, fd)),
  op('performance.analysePerformance', 'admin', 'id month', fd => a17.analysePerformanceAction(null, fd)),
  op('performance.orderCost', 'finance', 'orderId cost', fd => a17.orderCostAction(null, fd)),
  op('pricing.tripSave', 'pricing', 'lang destPort loadPort carrier departOn arriveOn price20 price20Cur price40 price40Cur acdFee acdCur truckingFee truckingCur portFee portCur note id', fd => a18.tripSaveAction(null, fd)),
  op('pricing.tripCommand', 'pricing', 'lang id cmd', fd => a18.tripCommandAction(fd)),
  op('pricing.importTrips', 'pricing', 'lang mode rows', fd => a18.importTripsAction({locale:'ar',lang:String(fd.get('lang')||'en'),mode:String(fd.get('mode')),rows:JSON.parse(String(fd.get('rows')))})),
  op('purchasing.purchaseStage', 'ops', 'orderId stage note', fd => a19.purchaseStageAction(null, fd)),
  op('purchasing.purchaseOverride', 'admin', 'orderId', fd => a19.purchaseOverrideAction(null, fd)),
  op('purchasing.purchaseItem', 'ops finance', 'itemId factoryName productUrl unitPrice priceCurrency', fd => a19.purchaseItemAction(null, fd)),
  op('quotes.staffSubmitDraft', 'support ops', 'orderId prohibitedAck', fd => a20.staffSubmitDraftAction(null, fd)),
  op('quotes.staffAnswerQuote', 'support', 'orderId quoteId answer how note reason', fd => a20.staffAnswerQuoteAction(null, fd)),
  op('quotes.staffMove', 'support ops', 'orderId to note', fd => a20.staffMoveAction(null, fd)),
  op('quotes.requestInfo', 'support', 'orderId note', fd => a20.requestInfoAction(null, fd)),
  op('quotes.sendQuote', 'support', 'orderId currency validUntil notes discount lines', fd => a20.sendQuoteAction(null, fd)),
  op('quotes.approveQuote', 'admin', 'quoteId note', fd => a20.approveQuoteAction(null, fd)),
  op('quotes.rejectApproval', 'admin', 'quoteId note', fd => a20.rejectApprovalAction(null, fd)),
  op('quotes.requestCredit', 'support', 'orderId reason days', fd => a20.requestCreditAction(null, fd)),
  op('quotes.approveCredit', 'admin', 'id note', fd => a20.approveCreditAction(null, fd)),
  op('quotes.rejectCredit', 'admin', 'id note', fd => a20.rejectCreditAction(null, fd)),
  op('quotes.orderBulkMove', 'support ops', 'ids to', fd => a20.orderBulkMoveAction(fd)),
  op('quotes.approvalBulk', 'admin', 'cmd what ids id note quoteId', fd => a20.approvalBulkAction(fd)),
  op('shipments.createShipment', 'ops', 'orderId mode carrier containerNo blNo eta cbm weightKg trackingUrl stage location', fd => a21.createShipmentAction(null, fd)),
  op('shipments.addEvent', 'ops', 'shipmentId stage location note statusId occurredAt', fd => a21.addEventAction(null, fd)),
  op('shipments.shipmentBulkStage', 'ops', 'stage ids', fd => a21.shipmentBulkStageAction(fd)),
  op('shipments.saveStageNames', 'admin', 'ar_KEY en_KEY', fd => a22.saveStageNamesAction(null, fd)),
  op('shipments.saveStatus', 'admin', 'id stage labelAr labelEn sort active', fd => a22.saveStatusAction(null, fd)),
  op('staff.staffDetails', 'admin', 'id name email phone username', fd => a23.staffDetailsAction(null, fd)),
  op('staff.staffCommand', 'admin', 'id cmd role', fd => a23.staffCommandAction(null, fd)),
  op('staff.staffSales', 'admin', 'id commissionRate teamLead', fd => a23.staffSalesAction(null, fd)),
  op('staff.staffRate', 'finance', 'id commissionRate', fd => a23.staffRateAction(null, fd)),
  op('staff.staffBulk', 'admin', 'ids status role', fd => a24.staffBulkAction(fd)),
  op('staff-entry.addCustomer', 'all', 'fullName country phone companyName email flow', fd => a25.addCustomerAction(null, fd)),
  op('staff-entry.staffNewTicket', 'support ops', 'customerId subject category orderId body files', fd => a25.staffNewTicketAction(null, fd)),
  op('staff-entry.staffNewClaim', 'ops support finance', 'customerId shipmentId kind description claimedAmount currency files', fd => a25.staffNewClaimAction(null, fd)),
  op('staff-entry.staffProductRequest', 'all', 'customerId slug quantity note', fd => a25.staffProductRequestAction(null, fd)),
  op('staff-entry.staffShipping', 'all', 'customerId cnCityId destCountry destCityId addressId mode seaMethod delivery portId containers isConsolidation supplierCount cargoDescription docPurchase docInvoice docOrigin docPacking packingMethod supplierName supplierPhone supplierNotes receiptIds madeInChinaLabel reinforcedPacking type qty prohibitedAck', fd => a25.staffShippingAction(null, fd)),
  op('staff-entry.staffCustoms', 'all', 'customerId commercialName crNumber taxNumber exportCountry importCountry mode portId blNo arrivalDate goodsDescription goodsValue currency needsDelivery addressId prohibitedAck', fd => a25.staffCustomsAction(null, fd)),
  op('staff-entry.staffPurchase', 'all', 'customerId items budget currency destCountry destCityId needShipping inspection prohibitedAck', fd => a25.staffPurchaseAction(null, fd)),
  op('staff-entry.staffTransport', 'all', 'customerId country fromCityId toCityId pickupAddress dropoffAddressId dropoffText vehicleType cargoDescription pieces weightKg cbm pickupDate prohibitedAck', fd => a25.staffTransportAction(null, fd)),
  op('staff-entry.staffPacking', 'all', 'orderId cartons', fd => a25.staffPackingAction(null, fd)),
  op('staff-entry.staffShipment', 'all', 'customerId orderChoice orderId quickType quickDescription quickDestCountry mode carrier containerNo blNo eta cbm weightKg trackingUrl stage location', fd => a25.staffShipmentAction(null, fd)),
  op('store.categorySave', 'admin', 'id nameEn slug nameAr nameZh sort hidden', fd => a26.categorySaveAction(null, fd)),
  op('store.categoryDelete', 'admin', 'id', fd => a26.categoryDeleteAction(fd)),
  op('store.productSave', 'admin', 'id specsAr specsEn images nameEn brand model categoryId slug nameAr nameZh summaryAr summaryEn featuresAr featuresEn catalogUrl internalNote sort hidden', fd => a26.productSaveAction(null, fd)),
  op('store.productCommand', 'admin', 'id cmd', fd => a26.productCommandAction(fd)),
  op('store.requestUpdate', 'admin', 'id status staffNote', fd => a26.requestUpdateAction(null, fd)),
  op('store.productBulk', 'admin', 'ids cmd hidden', fd => a26.productBulkAction(fd)),
  op('store.categoryBulk', 'admin', 'ids cmd hidden', fd => a26.categoryBulkAction(fd)),
  op('support.staffReply', 'support ops', 'ticketId body files after', fd => a27.staffReplyAction(null, fd)),
  op('support.staffStatus', 'support ops', 'status ticketId', fd => a27.staffStatusAction(fd)),
  op('support.staffAssign', 'support ops', 'ticketId', fd => a27.staffAssignAction(fd)),
  op('support.staffSetAssignee', 'admin', 'ticketId assignee', fd => a27.staffSetAssigneeAction(fd)),
  op('support.ticketBulk', 'support ops', 'ids status cmd', fd => a27.ticketBulkAction(fd)),
  op('tasks.taskSave', 'all', 'title note dueOn startOn priority repeat projectId orderNo trackingNo id assigneeId allStaff assignees customerId labels', fd => a28.taskSaveAction(null, fd)),
  op('tasks.taskStatus', 'all', 'to id', fd => a28.taskStatusAction(fd)),
  op('tasks.taskDelete', 'all', 'id', fd => a28.taskDeleteAction(fd)),
  op('tasks.taskBulk', 'all', 'ids cmd to id', fd => a28.taskBulkAction(fd)),
  op('tasks.checklistAdd', 'all', 'title taskId', fd => a28.checklistAddAction(null, fd)),
  op('tasks.checklistItem', 'all', 'id op', fd => a28.checklistItemAction(fd)),
  op('tasks.commentAdd', 'all', 'body taskId', fd => a28.commentAddAction(null, fd)),
  op('tasks.commentDelete', 'all', 'id', fd => a28.commentDeleteAction(fd)),
  op('tasks.attachmentDelete', 'all', 'id', fd => a28.attachmentDeleteAction(fd)),
  op('tasks.labelSave', 'admin', 'name color id', fd => a28.labelSaveAction(null, fd)),
  op('tasks.labelDelete', 'admin', 'id', fd => a28.labelDeleteAction(fd)),
  op('tasks.projectSave', 'all', 'id ownerId name description startOn endOn status members', fd => a28.projectSaveAction(null, fd)),
  op('tasks.projectQuick', 'all', 'name description ownerId startOn endOn status', fd => a28.projectQuickAction(fd)),
  op('tasks.staffNotificationsRead', 'all', '', fd => a28.staffNotificationsReadAction(fd)),
  op('tasks.projectStatus', 'all', 'ids status', fd => a28.projectStatusAction(fd)),
  op('warehouse.receiptOrder', 'ops', 'id orderId', fd => a29.receiptOrderAction(null, fd)),
  op('warehouse.waybill', 'ops', 'id shippingMark mode description cartons weightKg cbm', fd => a29.waybillAction(null, fd)),
  op('warehouse.receiptCondition', 'ops', 'id condition conditionNote', fd => a29.receiptConditionAction(null, fd)),
  op('warehouse.volume', 'ops', 'orderId receiptId expected received', fd => a29.volumeAction(null, fd)),
  op('warehouse.receiptCheck', 'ops', 'id goodsMatch matchNote customerReason permits', fd => a29.receiptCheckAction(null, fd)),
  op('warehouse.receiptLines', 'ops', 'id lineItem lineName lineQty lineCondition lineNote', fd => a29.receiptLinesAction(null, fd)),
  op('warehouse.receiptPhotos', 'ops', 'id kind photos', fd => a29.receiptPhotosAction(null, fd)),
  op('warehouse.statement', 'ops', 'customerId op ids note', fd => a29.statementAction(null, fd)),
  op('warehouse.shipBatch', 'ops', 'id shipmentId', fd => a29.shipBatchAction(null, fd)),
  op('warehouse.dissolveBatch', 'ops', 'id', fd => a29.dissolveBatchAction(fd)),
  op('warehouse.recordReceipt', 'ops', 'customerId supplierName courierTrackingNo description cartons weightKg cbm shippingMark mode condition notes forOrderId photos goodsMatch matchNote customerReason permits', fd => a30.recordReceiptAction(null, fd)),
  op('warehouse.setReceiptStatus', 'ops', 'id to', fd => a30.setReceiptStatusAction(fd)),
  op('warehouse.receiptBulkStatus', 'ops', 'ids to', fd => a30.receiptBulkStatusAction(fd)),
  op('services.addInspectionReport', 'ops', 'orderId result summary checkedQty defectQty inspectedAt photos', fd => a31.addInspectionReportAction(null, fd)),
  op('services.recordSupplierPayment', 'finance', 'orderId amount currency rate reference paidAt status receipts', fd => a32.recordSupplierPaymentAction(null, fd)),
];
