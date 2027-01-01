import { requireMember } from "../middlewares/group.middleware.js";
import { Router } from "express";
import { protect } from "../middlewares/auth.middleware.js";
import { listMessages, sendMessage } from "../controllers/message.controller.js";

const router = Router();
router.use(protect);
router.route("/:groupId").all(requireMember).get(listMessages).post(sendMessage);
export default router;
