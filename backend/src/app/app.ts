import aiRoutes from "../routes/ai.routes.js";
import messageRoutes from "../routes/message.routes.js";
import personalRoutes from "../routes/personal.routes.js";
import express from "express";
import morgan from "morgan";
import cookieParser from "cookie-parser";
import authRoutes from "../routes/auth.routes.js";
import groupRoutes from "../routes/group.routes.js";
import expenseRoutes from "../routes/expense.routes.js";
import settlementRoutes from "../routes/settlement.routes.js";

const app = express();

app.use(morgan("dev"));
app.use(express.json());
app.use(cookieParser());

app.use("/api/ai", aiRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/personal", personalRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/groups", groupRoutes);
app.use("/api/expenses", expenseRoutes);
app.use("/api/settlements", settlementRoutes);

app.get("/health", (req, res) => {
  res.status(200).json({ status: "ok", service: "SplitPing API" });
});

export default app;
