import mongoose, { Schema, Document, Types } from "mongoose";

export interface IGroup extends Document {
  deletedAt?: Date;
  settlementLockUntil?: Date;
  name: string;
  description?: string;
  createdBy: Types.ObjectId;
  members: Types.ObjectId[];
  inviteCode: string;
  createdAt: Date;
  updatedAt: Date;
}

const groupSchema = new Schema<IGroup>(
  {
    deletedAt: { type: Date, select: false },
    settlementLockUntil: { type: Date, select: false },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      trim: true,
      default: "",
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    members: [
      {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true,
      },
    ],
    inviteCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
  },
  {
    timestamps: true,
  },
);

// Archived groups cannot be accessed or joined.
groupSchema.pre(["find", "findOne", "findOneAndUpdate"], function () {
  this.where({ deletedAt: null });
});

export const Group = mongoose.model<IGroup>("Group", groupSchema);
