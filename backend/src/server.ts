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

io.use(socketAuth);

io.on("connection", (socket) => {
  console.log("User connected:", socket.id);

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
