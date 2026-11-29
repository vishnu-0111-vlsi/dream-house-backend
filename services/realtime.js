let io = null;

const setIo = (instance) => {
    io = instance;
};

const emitTo = (room, event, payload) => {
    if (io) io.to(room).emit(event, payload);
};

module.exports = { setIo, emitTo };
