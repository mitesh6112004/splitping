import { Socket } from "socket.io";
import mongoose from "mongoose";
import { Group } from "../models/group.model.js";

type GroupResponse = {
    success : boolean;
    message : string;
};

type Ack = (response : GroupResponse) => void;

export const registerGroupEvents = (socket : Socket) => {

    socket.on("join_group", async (groupId: string, ack?: Ack) => {

        if (ack !== undefined && typeof ack !== "function") {
          return;
        }

      try {
        const userId = socket.data.userId;

        if (
          typeof groupId !== "string" ||
          !mongoose.isObjectIdOrHexString(groupId)
        ) {
          return ack?.({
            success: false,
            message: "Invalid group ID",
          });
        }

        const group = await Group.findById(groupId);

        if (!group) {
          return ack?.({
            success: false,
            message: "Group not found",
          });
        }

        const isMember = group.members.some(
          (memberId) => String(memberId) === userId,
        );

        if (!isMember) {
          return ack?.({
            success: false,
            message: "Access denied, not a group member",
          });
        }

        await socket.join(`group:${group._id}`);

        ack?.({
          success: true,
          message: "Group joined successfully",
        });
      } catch {
        ack?.({
          success: false,
          message: "Failed to join group",
        });
      }
    }); 

     socket.on("leave_group", async (groupId: string, ack?: Ack) => {

        if (ack !== undefined && typeof ack !== "function") {
          return;
        }

       try {
         if (
           typeof groupId !== "string" ||
           !mongoose.isObjectIdOrHexString(groupId)
         ) {
           return ack?.({
             success: false,
             message: "Invalid group ID",
           });
         }

         await socket.leave(`group:${groupId.toLowerCase()}`);

         ack?.({
           success: true,
           message: "Group left successfully",
         });
       } catch {
         ack?.({
           success: false,
           message: "Failed to leave group",
         });
       }
     });
}
