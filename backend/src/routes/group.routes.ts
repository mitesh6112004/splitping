import { Router } from "express";
import {
  createGroup,
  deleteGroup,
  getMyGroups,
  joinGroup,
  getGroupById,
} from "../controllers/group.controller.js";
import { protect } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(protect);

router.post("/", createGroup);
router.get("/", getMyGroups);
router.post("/join", joinGroup);
router.delete("/:groupId", deleteGroup);
router.get("/:groupId", getGroupById);

export default router;
