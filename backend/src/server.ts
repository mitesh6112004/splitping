import http from "http";
import { Server } from "socket.io";
import app from "./app/app.js";
import { config } from "./config/config.js";
import { connectDB } from "./config/db.js";
import { socketAuth } from "./middlewares/socketAuth.middleware.js";
import { registerGroupEvents } from "./sockets/group.socket.js";


const server = http.createServer(app);

export const io = new Server(server, {
  cors: {
    origin: "*",
  },
});

// Inactive rooms only need a refresh signal, never another group's expense data.
export function notifyBalances(groupId: string, members: readonly unknown[]) {
  io.to(members.map(id => "user:" + id))
    .except("group:" + groupId)
    .emit("balances:changed", { groupId });
}

io.use(socketAuth);

io.on("connection", (socket) => {
  console.log("User connected:", socket.id);

  socket.join(`user:${socket.data.userId}`);
  registerGroupEvents(socket);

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
