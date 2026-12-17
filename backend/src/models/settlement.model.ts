import mongoose, { Schema, Document, Types } from "mongoose";

export type SettlementStatus = "PENDING" | "CONFIRMED" | "REJECTED";

export interface ISettlement extends Document {
  group: Types.ObjectId;
  from: Types.ObjectId;
  to: Types.ObjectId;
  amount: number;
  status: SettlementStatus;
  upiNote?: string;
  confirmedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const settlementSchema = new Schema<ISettlement>(
  {
    group: {
      type: Schema.Types.ObjectId,
      ref: "Group",
      required: true,
      index: true,
    },
    from: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    to: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0.01,
    },
    status: {
      type: String,
      enum: ["PENDING", "CONFIRMED", "REJECTED"],
      default: "PENDING",
    },
    upiNote: {
      type: String,
      trim: true,
      default: "",
    },
    confirmedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  },
);

export const Settlement = mongoose.model<ISettlement>(
  "Settlement",
  settlementSchema,
);
