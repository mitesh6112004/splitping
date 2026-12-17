import mongoose from "mongoose";
import { config } from "./config.js";

export const connectDB = async () => {
  try {
    if (!config.MONGO_URI) {
      console.warn("MONGO_URI is not set in .env, skipping DB connection");
      return;
    }

    await mongoose.connect(config.MONGO_URI);
    console.log("MongoDB connected successfully");
  } catch (error) {
    console.error("MongoDB Connection failed: ", error);
    process.exit(1);
  }
};
