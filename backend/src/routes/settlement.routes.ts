import { Router } from "express";
import {
  createSettlement,
  confirmSettlement,
  getGroupSettlements,
  getGroupBalances,
} from "../controllers/settlement.controller.js";
import { protect } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(protect);

router.post("/", createSettlement);
router.patch("/:settlementId/confirm", confirmSettlement);
router.get("/group/:groupId", getGroupSettlements);
router.get("/group/:groupId/balances", getGroupBalances);

export default router;
