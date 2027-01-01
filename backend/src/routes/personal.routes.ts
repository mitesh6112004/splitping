import { Router } from "express";
import { protect } from "../middlewares/auth.middleware.js";
import { analytics, dashboard } from "../controllers/personal.controller.js";

const router = Router();
router.use(protect);
router.get("/analytics", analytics);

router.get("/dashboard", dashboard);

export default router;
