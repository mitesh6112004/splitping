import { Router } from "express";
import {
  createExpense,
  updateExpense,
  getGroupExpenses,
  deleteExpense,
} from "../controllers/expense.controller.js";
import { protect } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(protect);

router.post("/", createExpense);
router.patch("/:expenseId", updateExpense);
router.get("/group/:groupId", getGroupExpenses);
router.delete("/:expenseId", deleteExpense);

export default router;
