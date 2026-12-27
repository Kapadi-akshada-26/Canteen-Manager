import { Router } from "express";
import { validate } from "../../middleware/validate.js";
import { deleteBody, idParam } from "../../utils/validators.js";
import { foodItemBody, foodItemListQuery, foodItemStatusBody } from "./food-items.schema.js";
import * as c from "./food-items.controller.js";

const router = Router();

router.get("/", validate({ query: foodItemListQuery }), c.listFoodItems);
router.post("/", validate({ body: foodItemBody }), c.createFoodItem);
router.put("/:id", validate({ params: idParam, body: foodItemBody }), c.updateFoodItem);
router.patch("/:id/status", validate({ params: idParam, body: foodItemStatusBody }), c.setFoodItemStatus);
router.delete("/:id", validate({ params: idParam, body: deleteBody }), c.deleteFoodItem);

export default router;
