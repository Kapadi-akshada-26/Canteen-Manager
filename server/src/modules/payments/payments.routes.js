import { Router } from "express";
import { validate } from "../../middleware/validate.js";
import { deleteBody, idParam } from "../../utils/validators.js";
import { paymentBody, paymentListQuery } from "./payments.schema.js";
import * as c from "./payments.controller.js";

const router = Router();

router.get("/", validate({ query: paymentListQuery }), c.listPayments);
router.post("/", validate({ body: paymentBody }), c.postPayment);
router.delete("/:id", validate({ params: idParam, body: deleteBody }), c.removePayment);

export default router;
