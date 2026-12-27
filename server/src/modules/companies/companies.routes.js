import { Router } from "express";
import { validate } from "../../middleware/validate.js";
import { deleteBody, idParam } from "../../utils/validators.js";
import { companyBody, companyListQuery, companyStatusBody } from "./companies.schema.js";
import * as c from "./companies.controller.js";

const router = Router();

router.get("/", validate({ query: companyListQuery }), c.listCompanies);
router.post("/", validate({ body: companyBody }), c.createCompany);
router.get("/:id", validate({ params: idParam }), c.getCompany);
router.put("/:id", validate({ params: idParam, body: companyBody }), c.updateCompany);
router.patch("/:id/status", validate({ params: idParam, body: companyStatusBody }), c.setCompanyStatus);
router.delete("/:id", validate({ params: idParam, body: deleteBody }), c.deleteCompany);

export default router;
