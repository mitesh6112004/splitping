import http from "http";
import { Server } from "socket.io";
import app from "./app/app.js";
import { config } from "./config/config.js";
import { connectDB } from "./config/db.js";


const server = http.createServer(app);

export const io = new Server(server, {
  cors: {
    origin: "*",
  },
});

io.on("connection", (socket) => {
  console.log("User connected:", socket.id);

  socket.on("join_group", (groupId: string) => {
    if (!groupId) return;
    socket.join(`group:${groupId}`);
  });

  socket.on("leave_group", (groupId: string) => {
    if (!groupId) return;
    socket.leave(`group:${groupId}`);
  });

  socket.on("disconnect", () => {
    console.log("User disconnected:", socket.id);
  });
});

const startServer = async () => {
  await connectDB();

  server.listen(config.PORT, () => {
    console.log(`SplitPing server running on http://localhost:${config.PORT}`);
  });
};

startServer();
