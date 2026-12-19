import { Router } from "express";
import {
  createExpense,
  getGroupExpenses,
  deleteExpense,
} from "../controllers/expense.controller.js";
import { protect } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(protect);

router.post("/", createExpense);
router.get("/group/:groupId", getGroupExpenses);
router.delete("/:expenseId", deleteExpense);

export default router;
