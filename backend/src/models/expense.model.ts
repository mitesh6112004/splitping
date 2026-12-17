import mongoose, { Schema, Document, Types } from "mongoose";

export interface IPayer {
  user: Types.ObjectId;
  amount: number;
}

export interface ISplit {
  user: Types.ObjectId;
  amount: number;
}

export type SplitType = "EQUAL" | "EXACT" | "PERCENTAGE";

export interface IExpense extends Document {
  group: Types.ObjectId;
  title: string;
  totalAmount: number;
  paidBy: IPayer[]; // Supports single ya multiple payers
  splitType: SplitType;
  splits: ISplit[]; // Har member ka final owed amount
  createdBy: Types.ObjectId;
  date: Date;
  createdAt: Date;
  updatedAt: Date;
}

const payerSchema = new Schema<IPayer>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  { _id: false },
);

const splitSchema = new Schema<ISplit>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  { _id: false },
);

const expenseSchema = new Schema<IExpense>(
  {
    group: {
      type: Schema.Types.ObjectId,
      ref: "Group",
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0.01,
    },
    paidBy: {
      type: [payerSchema],
      required: true,
    },
    splitType: {
      type: String,
      enum: ["EQUAL", "EXACT", "PERCENTAGE"],
      default: "EQUAL",
    },
    splits: {
      type: [splitSchema],
      required: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    date: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  },
);

export const Expense = mongoose.model<IExpense>("Expense", expenseSchema);
