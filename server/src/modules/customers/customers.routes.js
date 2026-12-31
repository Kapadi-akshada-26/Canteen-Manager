import { Router } from "express";
import { prisma } from "../../lib/prisma.js";
import { validate } from "../../middleware/validate.js";
import { deleteBody, idParam } from "../../utils/validators.js";
import { adminName } from "../orders/orderHistory.js";
import { customerBody, customerListQuery, customerPaymentBody, customerStatusBody, purchaseBody } from "./customers.schema.js";
import * as s from "./customers.service.js";

const router = Router();
const byId = { params: idParam };

const remove = (work, message) => async (req, res) => {
  await work(req.valid.params.id, { reason: req.valid.body.reason, deletedBy: await adminName(req) });
  res.json({ message });
};

router.get("/", validate({ query: customerListQuery }), async (req, res) => {
  res.json(await s.listCustomers(req.valid.query));
});
router.post("/", validate({ body: customerBody }), async (req, res) => {
  res.status(201).json({ customer: await s.createCustomer(req.valid.body) });
});

router.delete("/purchases/:id", validate({ ...byId, body: deleteBody }), remove(s.deletePurchase, "Purchase deleted"));
router.delete("/payments/:id", validate({ ...byId, body: deleteBody }), remove(s.deletePayment, "Payment deleted"));

router.get("/:id", validate(byId), async (req, res) => {
  res.json(await s.getCustomer(req.valid.params.id));
});
router.put("/:id", validate({ ...byId, body: customerBody }), async (req, res) => {
  res.json({ customer: await s.updateCustomer(req.valid.params.id, req.valid.body) });
});
router.patch("/:id/status", validate({ ...byId, body: customerStatusBody }), async (req, res) => {
  res.json({ customer: await prisma.customer.update({ where: { id: req.valid.params.id }, data: { isActive: req.valid.body.isActive } }) });
});
router.delete("/:id", validate({ ...byId, body: deleteBody }), remove(s.deleteCustomer, "Customer deleted"));

router.post("/:id/purchases", validate({ ...byId, body: purchaseBody }), async (req, res) => {
  res.status(201).json({ purchase: await s.addPurchase(req.valid.params.id, req.valid.body, await adminName(req)) });
});
router.post("/:id/payments", validate({ ...byId, body: customerPaymentBody }), async (req, res) => {
  res.status(201).json({ payment: await s.addPayment(req.valid.params.id, req.valid.body, await adminName(req)) });
});

export default router;
