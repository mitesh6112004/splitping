import express from "express";
import morgan from "morgan";
import cookieParser from "cookie-parser";
import authRoutes from "../routes/auth.routes.js";
import groupRoutes from "../routes/group.routes.js";

const app = express();

app.use(morgan("dev"));
app.use(express.json());
app.use(cookieParser());

app.use("/api/auth", authRoutes);
app.use("/api/groups", groupRoutes);

app.get("/health", (req, res) => {
  res.status(200).json({ status: "ok", service: "SplitPing API" });
});

export default app;
