import { Socket } from "socket.io";
import jwt from "jsonwebtoken";
import { config } from "../config/config.js";
import { User } from "../models/user.model.js";

export const socketAuth = async (socket : Socket,next : (err?: Error) => void) : Promise<void> => {
    try {
        const token = socket.handshake.auth.token;

        if(typeof token !== "string" || !token) {
            return next(new Error("Access token missing"));
        }

        const decoded = jwt.verify(token,config.JWT_ACCESS_SECRET,{
            algorithms: ["HS256"]
        });

        if(typeof decoded === "string" || typeof decoded.userId !== "string" || typeof decoded.tokenVersion !== "number") {
            return next(new Error("Invalid access token"));
        }

        const user = await User.findById(decoded.userId).select("tokenVersion");

        if(!user || user.tokenVersion !== decoded.tokenVersion) {
            return next(new Error("Session expired"));
        }

        socket.data.userId = decoded.userId ;

        next();

    } catch (error) {
        next(new Error("Authentication failed"));
    }
}