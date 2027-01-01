import { Router, raw, ErrorRequestHandler } from "express";
import { protect } from "../middlewares/auth.middleware.js";
import { requireMember } from "../middlewares/group.middleware.js";
import { confirmDraft, textDraft, voiceDraft, receiptDraft } from "../controllers/ai.controller.js";
import { AIError } from "../utils/gemini.js";

const router = Router();
router.use(protect);
router.post("/:groupId/text", requireMember, textDraft);
router.post("/:groupId/voice", requireMember, raw({ type: "*/*", limit: "8mb", inflate: false }), voiceDraft);
router.post("/:groupId/receipt", requireMember, raw({ type: "*/*", limit: "5mb", inflate: false }), receiptDraft);
router.post("/:groupId/confirm", requireMember, confirmDraft);

const aiErrors: ErrorRequestHandler = (error, req, res, next) => {
  if (error instanceof AIError) {
    if (error.retryAfter !== undefined) res.set("Retry-After", String(error.retryAfter));
    res.status(error.status).json({ message: error.message, retryAfterSeconds: error.retryAfter });
  } else if (error.type === "entity.too.large") res.status(413).json({ message: "Upload too large" });
  else next(error);
};
router.use(aiErrors);
export default router;
