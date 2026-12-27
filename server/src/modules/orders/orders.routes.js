import { Router } from "express";
import { validate } from "../../middleware/validate.js";
import { deleteBody, idParam } from "../../utils/validators.js";
import { orderBody, orderDeliveryBody, orderListQuery, orderStatusBody, orderUpdateBody } from "./orders.schema.js";
import * as c from "./orders.controller.js";

const router = Router();

router.get("/", validate({ query: orderListQuery }), c.listOrders);
router.post("/", validate({ body: orderBody }), c.postOrder);
router.get("/:id", validate({ params: idParam }), c.getOrder);
router.put("/:id", validate({ params: idParam, body: orderUpdateBody }), c.putOrder);
router.patch("/:id/status", validate({ params: idParam, body: orderStatusBody }), c.patchOrderStatus);
router.patch("/:id/delivery", validate({ params: idParam, body: orderDeliveryBody }), c.patchOrderDelivery);
router.delete("/:id", validate({ params: idParam, body: deleteBody }), c.removeOrder);

export default router;
