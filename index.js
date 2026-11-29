const http = require("http");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const { Server } = require("socket.io");
const config = require("./config");
const { createApp } = require("./app");
const { setIo } = require("./services/realtime");

mongoose.set("strictQuery", true);

async function start({ mongoUri = config.mongoUri, beforeListen } = {}) {
    await mongoose.connect(mongoUri);
    console.log("connected to DB");
    if (beforeListen) await beforeListen();

    const server = http.createServer(createApp());
    const io = new Server(server, { cors: { origin: "*" } });
    // Clients connect with { auth: { token } } and receive events in their personal room.
    io.use((socket, next) => {
        try {
            socket.userId = jwt.verify(socket.handshake.auth?.token, config.jwtSecret).sub;
            next();
        } catch (e) {
            next(new Error("unauthorized"));
        }
    });
    io.on("connection", (socket) => socket.join(`user:${socket.userId}`));
    setIo(io);

    await new Promise((resolve, reject) => {
        server.once("error", (err) => {
            if (err.code === "EADDRINUSE") {
                err.message = `Port ${config.port} is already in use. Another Dream House server is probably still running in a different window; use that one or close it first.`;
            }
            reject(err);
        });
        server.listen(config.port, resolve);
    });
    console.log(`server started on port ${config.port}`);
    return server;
}

module.exports = { start };

if (require.main === module) {
    start().catch((err) => {
        console.error("Failed to start:", err.message);
        process.exit(1);
    });
}
