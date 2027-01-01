import { Schema, model } from "mongoose";

const messageSchema = new Schema({
  group: { type: Schema.Types.ObjectId, ref: "Group", required: true },
  sender: { type: Schema.Types.ObjectId, ref: "User", required: true },
  content: { type: String, trim: true, required: true, maxlength: 2000 },
}, { timestamps: true });

messageSchema.index({ group: 1, _id: -1 });
export const Message = model("Message", messageSchema);
