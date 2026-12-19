import { Router } from "express";
import { validate } from "../../middleware/validate.js";
import { idParam } from "../../utils/validators.js";
import { orderBody, orderListQuery, orderStatusBody } from "./orders.schema.js";
import * as c from "./orders.controller.js";

const router = Router();

router.get("/", validate({ query: orderListQuery }), c.listOrders);
router.post("/", validate({ body: orderBody }), c.postOrder);
router.get("/:id", validate({ params: idParam }), c.getOrder);
router.put("/:id", validate({ params: idParam, body: orderBody }), c.putOrder);
router.patch("/:id/status", validate({ params: idParam, body: orderStatusBody }), c.patchOrderStatus);

export default router;
