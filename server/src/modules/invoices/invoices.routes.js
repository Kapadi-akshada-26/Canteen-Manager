import { Router } from "express";
import { validate } from "../../middleware/validate.js";
import { deleteBody, idParam } from "../../utils/validators.js";
import { createInvoiceBody, discountBody, invoiceListQuery, pdfQuery, previewQuery } from "./invoices.schema.js";
import * as c from "./invoices.controller.js";

const router = Router();

router.get("/", validate({ query: invoiceListQuery }), c.listInvoices);
router.get("/preview", validate({ query: previewQuery }), c.previewInvoice);
router.post("/", validate({ body: createInvoiceBody }), c.postInvoice);
router.get("/:id/pdf", validate({ params: idParam, query: pdfQuery }), c.invoicePdf);
router.get("/:id", validate({ params: idParam }), c.getInvoice);
router.put("/:id/discount", validate({ params: idParam, body: discountBody }), c.putDiscount);
router.delete("/:id", validate({ params: idParam, body: deleteBody }), c.removeInvoice);

export default router;
